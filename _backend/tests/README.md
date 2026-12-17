# Tests for the pt backend, field tools and shared kits

Twenty-one automated test suites live here. They are robot users: each one loads the real
code, clicks through entire sessions in a simulated browser, and checks that
everything behaves. They catch breakage in seconds that manual testing would take
fifteen minutes to find, or miss entirely.

- `qa-worker.mjs` tests `../pt-worker.js` (the Cloudflare Worker) against a fake
  in-memory database. It covers session creation, the session-key gate for closed
  sessions, open sessions (code-only reads and writes under the opened paths, key
  for everything else), seat claiming, path validation, the origin lock, the write
  times a read can carry for presence, the feedback routes (tester codes, comments
  testers can change only for themselves, the team key, reviews with Ignore and still
  open, caps, context that is trimmed rather than refused, edits that keep the stored
  context, newer words that a late request can't undo, delete markers, counts that
  can't double, and bodies checked by size however they arrive), and the
  retention sweeps. No Cloudflare
  account or network needed.
- `qa-pyc.js` tests `../../field-tools/chips/index.html` (Place Your Chips) in a
  simulated browser. It runs a full rehearsal session: studio setup, facilitator
  console, bot players, spotlight discussion, edit windows, the report, plus the
  live-mode wire protocol (session keys, the locked screen, recovery).
- `qa-pair-poll.mjs` tests `../../field-tools/pair-poll/index.html` (Pair Poll) in a
  simulated browser, and runs its live mode against the real worker code with the
  fake database, so the console and the phones talk to the actual gate, open-path
  and prefix-read logic. It covers the five-step studio and its guidance, setup links
  old and new, joining by code, by link and by QR (the lobby QR is decoded with jsQR
  every run), both pacing modes, both reveal cadences, reveal mode and its keyboard,
  the mirrored slides, the diverging bar, re-opening, the recap and report, the frost
  timing, links from sessions started before the code-join release, the bot test
  drive, and the gate screens.
- `qa-room-pulse.mjs` tests `../../field-tools/room-pulse/index.html` (Room Pulse) in a
  simulated browser, against the real worker code with the fake database. It checks the
  math directly (balanced rounds, the Focused run of opposites then winners, wins out of
  times shown, when a tie stays a split, where each dot is placed, headline wording that
  matches the numbers across 2,000 random rooms and never leaves out a side of the map
  holding a fifth of the room, a shift that is named only when the numbers back it,
  facilitator notes that agree with the headline, and a small accuracy study comparing
  Focused with every pair), then runs whole sessions: the four-step studio and its word
  map, joining by link and by code (the lobby QR is decoded with jsQR), presence by the
  worker's clock (asleep phones still count, closed pages leave, a reloaded console never
  over-counts, two tabs are two people), answering with the trail of picks, the room's
  progress figure, the private first look with its notes, the reveal and the shift on the
  console, a projector tab and every phone, reloads, a newcomer at the second pulse, a
  Focused session, an older session, the results download and reading it back, the
  over-time player, ending with undo, the gate screens, and the test drive.
- `qa-success-factors.mjs` tests `../../field-tools/success-factors/index.html` (Success Factors) in a
  simulated browser, against the real worker code with the fake database. It runs a whole session with
  a studio, a console and several laptops: the stepped setup and its limits, the sentence prompt that
  fills in from the initiative, setup links, the closed session and the key the worker demands, the
  console's sound button, the lobby QR (decoded with jsQR) and both copy buttons, the welcome and seats
  and mascots (two people picking one mascot at once, the 21st person refused), private ideas with edit
  and delete, timers that start on their own with pause and a minute up or down, the chimes at one minute
  and zero, one clock across laptops 30 seconds apart that locks input at zero and moves on after a 3-2-1,
  the meter's marks and the bell at the goal, sharing one idea at a time from your own list beside the
  shared board (and the phone tabs between them), builds written right under the card they build on (a
  half-written build survives the board redrawing) or dragged onto it, pausing every laptop's screen with
  the clock, grouping by drag and by menu (never more than 3 writes), naming, merge, split, delete, edits
  with history, undo, rewording the prompt, unshared ideas joining the board after sharing, marking what
  has to be true in private and then talking through the splits (everyone, some, nobody), sorting by drag
  and by menu across three columns, a vote on every card with builds drawn as chains, the cap, no tallies
  until the reveal, votes given back after going back, redraws that never come from other people's ideas,
  marks or votes, the vote closing at zero, the reveal (standby, essentials as stones, the podium with ties
  stated plainly), Olympic ranking (ties at every position and 2,000 random tallies), Finalize, the report
  and its appendix, downloads on every laptop and from the wrap-up after the session ends, Email this
  through the send kit, a reload that keeps its seat, two console tabs, presence, ending with undo, a full
  20-seat, 300-idea session against the row and size limits, the test drive with its participant view and
  no network, and every one of the 33 feedback screens rebuilt in the board's sandboxed frame.
- `qa-icebreakers.mjs` tests `../../field-tools/icebreakers/index.html` (Icebox) in a simulated
  browser, against the real worker code with the fake database. It checks the box itself (every
  game, pack, set, announcer line, theme and band is complete, and no twist is named where the
  room can read it), then the scoring and matching directly (bluffs, best answer, guess who, two
  truths, the show of hands and its tolerance by room size, word matching through case, accents,
  plurals and any alphabet, brain twins, who gets featured). Then it runs whole sessions with a
  stage and several controllers: the front page and its looks, opening an open session with an
  eight-letter code and what the code alone can and cannot do, a worker that does not gate the
  tool yet (no live session starts), games that wait until the room is big enough, the lobby QR
  (decoded with jsQR), joining by link and by typed letters, every kind of round with its points
  worked out by hand (including the second fake in Spot the Fake and the secret card), pause, more
  time and skip, hiding an answer and voiding a round, removing a player, changing the look
  mid-game, sets with one running score, reloads of a controller and of the stage mid-vote and on
  a finished reveal, a late joiner, clocks that run out, an answer sent in the last second, two
  quick taps arriving out of order, a full room of 60 against the worker's row and size limits,
  ending with undo, the gate screens, the reveal played as a show with motion on, the practice
  room with no network, the one-filled-button and no-forward-controls rules on every screen, and
  every one of the 58 feedback screens rebuilt in one frame.
- `qa-good-call.mjs` tests `../../field-tools/good-call/index.html` (Good Call) in a simulated browser,
  against the real worker code with the fake database. It runs a whole session with a console and seven
  phones: the stepped setup and setup links, the closed session and its key, the lobby QR (decoded with
  jsQR), joining with a first name and a table number, the facilitator moving someone with two taps,
  tables of one to four and the stations each gets, orders passing between real players station by
  station, the book, the clock (pause, a minute up or down, the chimes, every phone locking at zero),
  pausing every screen, a move stamped after time was called that never counts, names on every hand-off,
  sending back, a phone reloading mid-round without losing its moves, covering for a phone that went
  away, a late arrival, points kept off the public row until the audit, the audit and debrief numbers
  worked out again from the stored moves, the hidden AI and the own-call bonus, the final board, ending
  with undo, a full room of 60, the gate screens, the practice room with no network, and every feedback
  screen rebuilt in one frame. It also plays random rooms of 2 to 12 desks of 1 to 5 people, with ties,
  and checks that the board, the public row, every phone and the rules agree on every score and place.
- `qa-reimagine-work.mjs` tests `../../reimagine-work/index.html` (Reimagine Work with AI, the deck that runs
  its own workshop) in a simulated browser, against the real worker code with the fake database. It checks the
  room's arithmetic directly: people with no team kept off every team, a team taking its latest name and its
  latest answer from whoever on it typed last, a team's guess being the average of its people's guesses, the
  four lists, a pasted museum placard split into a headline and a body, the sponsor's answers, bets with a taken
  monkey, a team's stake capped at three lights and never on its own bet, one light always being one light, the
  standing, the data file (with anything that starts like a spreadsheet formula made plain text), and the report
  with everything typed escaped. Then it runs a whole session with a stage and seven phones in three teams: the
  three-step setup (two questions about teams: at random or assigned, and one room or a video call; a choice
  redraws nothing), setup links, a worker that doesn't gate the tool (no
  live session starts), the closed session and its key, the join slide's QR and Join info (both decoded with
  jsQR), joining with a first name only, names on the join slide set out by their width so none overlap, the
  facilitator mixing everyone into teams, a team with no name given a late one, then every slide and every
  step in order. Robot participants do each activity through the page's own buttons and fields, in each way of
  working: on your own, a team talk with no phones (every phone dark and asking for nothing), and a team talk
  followed by one answer for the team (one person takes the keys with “I’ll type!”, teammates see who is typing
  and the words so far and can touch nothing, anyone can take over with those words, and asking to change a sent
  answer takes the keys). It checks every reveal on the stage (guesses landing before the answer, every team's answer on the
  slide, one answer put up large, the museum, the split, the scoreboards, the stakes), what each phone shows
  after each reveal, the spotlight reaching only that team's phones, the sponsor's answers and backing, the
  ten-minute break, the drum roll and the lantern on every phone. It covers what people keep (the Ready List on
  every phone with the team's entries marked, the participant's download, the facilitator's report and data
  file), the clock (starts on its own, pause, a minute up or down, no Eyes up, nothing locking at zero, and the
  same end chime however the clock reaches zero),
  typing that is never wiped by a teammate's or another team's answer, a late arrival who picks a team by its
  number and name, a phone
  with no network that keeps its answer, reloads of a phone and of the stage, two facilitator windows (the one
  that acted last leads, the other follows and writes nothing), the notes (only ever in their own window, which
  names the closest team and its average guess), the gate screens and ending with undo. Two short sessions cover the other ways teams form: breakout rooms on a call (the slide says how many
  rooms to make, each phone asks for its room number, a wrong pick can be changed, an empty room is no team) and
  teams people already know (numbers open as the slide arrives). A third session has five teams: two teammates
  taking the keys at the same moment end with one typist, then the room votes on what the teams spotted (up to
  three picks each, never your own team's, no counts until the vote closes, a tie for third, and only the top
  answers on the Watch list; with three answers or fewer the deck passes over the vote). The test drive runs with practice people and
  no network, and the same slides are rebuilt for rooms of 6, 30 and 100 (twenty teams at most; more than twelve
  answers scroll at a size people can read). The feedback hook rebuilds every one
  of its screens. It covers a session without internet too: every picture asked for as the stage opens, a stage
  reloaded with no connection coming back on its slide from what the tab remembered and sending its change
  once the connection returns, a stage or a phone opened with no connection waiting and trying again (never
  the ended-session screen), and a worker that answers with an error treated the same way. Last, it runs
  `../../reimagine-work/sw.js` (the script that keeps a copy of the page on a facilitator's device) in a small
  stand-in for the browser, because a service worker cannot run in jsdom: the page from the network first and
  past the browser's own ten-minute copy, the kept page when the network fails or hangs, a stuck download that
  doesn't hold up the next one, pictures downloaded once and fetched fresh when their contents change, fonts,
  the list the page sends, a new version clearing the old one, a taken-down page deleting its copy, the OFF
  switch, and everything the script must never touch (the worker, anything sent, other pt pages, other sites).
- `qa-reimagination-lab-workshop.mjs` tests `../../reimagination-lab-workshop/index.html` (the Reimagination
  Lab workshop, built on the page behind Reimagine Work with AI) in a simulated browser, against the real worker
  code with the fake database. It checks the room's arithmetic directly: a team taking its latest answer from
  whoever on it typed last, two teams never holding one name, a chain of "in order to" with the line the team
  picked as its purpose, the question built from who it is for and what they should be able to do (or the
  team's own words where it rewrote the line), a list of up to eight steps, the new workflow as one ordered
  list (each step's move and how, new steps where the team put them), a peak or a better ending kept apart
  from that workflow with the words of its own step, or both when a team adds the second with time left (the
  extra module, Build a peak), the
  cards worth talking about where the room split, the referee question, the order of three options, the pairs
  of teams that share, the pond's averages, and each team's Lab notes read as a short story. Then it walks a whole
  session slide by slide and step by step with seven robot participants in three teams: the opener kept from
  Reimagine Work, the process slide's two reveals (three questions, then four actions), each of the team
  activities (one block of time for talking and capturing: every device shows the question and "We're ready",
  whoever taps it types for the team, then the wall of answers in each team's colour and the spotlight in that
  colour), the extra module left out at set up and switched on from More part way through, the eight swipes and where people split on the big screen and on every device,
  the referee question before the baseball story, the order and its answer, the pairs for sharing, and the
  close. It covers Back showing the slide before as it was left, one more Back opening a finished activity
  again with every answer kept (More offers the same), Back taking a build back before it leaves a slide,
  team panes that change where they stand as names arrive, a device keeping a screen the new slide does not
  change, how random teams are made (the press reads the list of
  people first, four people make two teams, anyone who joins later is placed on the smallest team, and teams
  can be mixed again until one has typed), the live words the notes window fills in and marks, "We're ready"
  pulsing by halfway through the time ("I'll type" when a team is only naming itself), the keys passing
  between teammates, a hand raised on a device, shown as one gold hand on the bar and lowered from the card
  that hand opens, against the real worker code, the clock in the band, late arrivals,
  reloads, an activity showing the answer it builds on, all three ways teams form, each device's own screens
  (one line at a time, the pick, lists built with a plus and put in order by a handle, the question a team can
  rewrite, the team's steps on the peak and moves screens with a move, a how and new steps, three rows dragged
  into order, a tap on your own name for your team, Lab notes that open at the top), walls that fit their type
  to the longest answer, the join slide's wording in a room and on a call, the downloads (a participant's page
  that opens on its team's name, the report, the data file, and that the two pages ask the web for nothing but
  one font and run no script), the last slide's pond filling by doubling from one gold pad, ending with undo, the
  test drive with no network, rooms of 4, 6, 30 and 100 on walls that never scroll, the notes window (what
  is coming up, the lines for a room and for a call, the slide count with and without the extra module, a
  raised hand), a double press that cannot open and close an activity, the device the facilitator can show
  in the window and the page that frame loads, the clock's two signals, examples that rotate in an empty
  box, every feedback screen, the page's own rules (no dashes, Montserrat and Georgia only, only pt, the worker and Google
  Fonts, pictures stamped with a code for their contents) and `../../reimagination-lab-workshop/sw.js`, the
  saved-copy script, in the same stand-in for the browser that the Reimagine Work suite uses.
- `qa-first-contact.mjs` tests `../../field-tools/first-contact/index.html` (First Contact, stage 1) in a simulated browser.
  The game is one file with no backend. The suite checks the file itself (nothing loaded from outside pt, no calls, no
  analytics, fonts inside the file, no type under 14px), then the rules directly: twelve cards on three shelves that
  cost far more than a crew has; a plan made in order and held to its days and its money; cards that bring back a
  guess or evidence; tests that check whatever the crew believes when they run, and the board's idea when the crew has
  nothing to go on; a card run twice on the same people; the three rings and the lock; the free app landing once
  day 20 has passed, what it takes and what it leaves (a sign-up page that said no); the question at three sizes;
  the crew's own cards, which work once; the score; a verdict for every card in the flight log and what each group
  still needed; and scripted plans (five different routes are funded and finish ahead of Vane Labs, four that please
  the board or build first do not, and every winning plan outscores every losing one).
  Then it plays whole sessions through the page's own buttons: the film and the call at the end of it that has to be
  answered, the crew, a ship's name, the briefing with the sensor moved over a plate, the plan table (reading a card,
  adding, moving, taking out, the two meters, the crew's cards, the clock), the launch and its way back, the flight
  one card at a time (who a card is for, what a test will check, a call answered and a call declined, the file of
  reports, the lock, the Designer's change of plan), the news and the new plan, the board, the flight log, the score,
  Earth in three steps and the end with its two things to copy; a short plan that meets the news on the way to the
  board; saved games, including ones that no longer add up; the menu; a browser that blocks storage; the clock running
  out at the plan table; typed names shown as text and marked private; every one of the 42 screens the feedback board
  can open; and the clear strip the stage leaves under itself for a tester's comment bar.
- `qa-report-builder.mjs` tests `../../wbwai201/report-builder/index.html` (the WBWAI 201
  report builder) in a simulated browser. It loads made-up sessions built inside the file
  (no CSV files in the repo), and covers the highlights and their numbers, one organization
  and open enrolment wording, skipped and unanswered activities, section order, shortened
  names, the confidentiality line, the copy for Google Docs, and that the page's security
  lock still matches its script.
- `qa-kc-report-builder.mjs` tests `../../kc/report-builder/index.html` (the KickstartChange
  report builder) the same way, with made-up teams built inside the file. It covers one
  chapter per team (team, change, Hallway Huddle, then the rest), one change for everyone
  or one per team, the highlights and their numbers, skipped activities, columns its LABELS
  block hides, the copies for
  Google Docs and for AI, and that the page's security lock still matches its script.
- `qa-ai-impact-ladder.mjs` tests `../../field-tools/ai-impact-ladder/index.html` (AI Impact
  Ladder) in a simulated browser. It walks the whole conversation: the read on usage and
  results, the three-pick cap on leadership priorities, the ladder intro and each rung (status,
  split views, how you know, what's helping), the focus suggestion against the panel's
  scenarios and the "Worth a check" line, which measure sections open and what to start with,
  notes (left out of the report unless ticked), the plan fields, the text, report and CSV
  (escaping everything typed; downloads only on the hosted page), picking up after a reload,
  a browser that blocks storage, no analytics or brand names, and one primary button per screen.
- `qa-two-truths.mjs` tests `../../field-tools/two-truths/index.html` (Two Truths and a Hallucination) in a
  simulated browser, against the real worker code with the fake database. It checks the guess assignment
  directly (every set guessed the same number of times and never by its author, for rooms of 2 to 40), the
  scoring (spot it +1, pick a truth -1, +1 for each person fooled, guesses from an old assignment ignored),
  ties (a tie for 2nd leaves 3rd empty), the reveal's steps and the hallucination helper, then plays random
  rooms of 2 to 40 and checks that every place on the podium matches the scores and every breakdown adds up.
  Then it runs a whole session with a console and five
  participants: the stepped setup and setup links, a worker that doesn't gate the tool (no live session
  starts), the closed session and its key, the lobby QR (decoded with jsQR), joining with a name and a mascot,
  a reload that keeps its seat, writing with both kinds of help, submitting and changing a set, pausing every
  screen, a minute up, the lock at zero that sends in a complete unsubmitted set, someone with no set who
  watches, guessing in a stable shuffled order, scores worked out by hand, the reveal (standby, places,
  awards), anyone's three from the scores, each participant's breakdown adding up to their score, ending
  with undo, the test drive with no network, and every one of the 28 feedback screens.
  The live session uses the worker's own gated list; the ungated check takes two-truths off it through the
  GATED_TOOLS variable.
- `qa-reimagination-lab.mjs` tests `../../field-tools/reimagination-lab/index.html` (the
  Reimagination Lab) in a simulated browser. Since v10 the Lab is for one person, so it walks
  a whole solo session as it is live: the cover with its photo and ExperiencePoint's logo,
  how it works over two screens (the two questions, then the four actions, each a button that
  jumps to its step), the photos behind the first screens of steps 1 to 6 and the finish
  (where the dawn gives way to the photo once the change has played), the logo at the top
  that goes back to the start with every answer kept, the big timer's Close button, and Back
  and Next together in the middle of the bottom bar. Team mode is
  switched off by one line rather than deleted, so it also walks a whole team session, in a
  room and then on a call, on a copy with that line switched back on: the plan, the rail that fills with the group's own words (and
  shows only the names of steps still ahead), timers that take 30 seconds off or on and end
  once you move past their screen, the wall of eye-rollers, the vote revealed through Next
  with ties waiting for a pick, the why chain (each line unlocks the next) and picking which
  line is the real purpose, the three ways to draw it, the strip of frames the steps become
  (typed in between where the workflow starts and ends, moved, removed with undo), one face
  stamped on each frame, up to three steps picked to question as necessary or inherited, the
  captioned story player (silent when the sound is off, captions and sound in the player
  itself, and carrying on in captions when the voice can't play), the four moves (select a
  step and pick a move from its menu: cut, shrink or amplify with a line on how, a new step
  after it, or leave it as it was, by mouse or keyboard), the new workflow in Share it, the
  workshops with one way to contact ExperiencePoint, the finish that plays today's workflow
  turning into the new one before the card (with motion on, and at once with reduced
  motion), and the first test. The solo walk also checks that no team-only screen shows, that
  a session saved in team mode opens for one person, and one screen at a time with at most
  one filled button. It
  checks that typed text never runs as code, that everything the group types (and every
  line that quotes it) is marked private for the feedback kit, two tabs open on one
  session, the Light and Dark setting, print, the outcome image, Email this with the real
  send kit, picking up after a reload (including sessions saved by earlier versions and
  screens that have since gone, and steps edited after the moves keeping their changes),
  clear with undo, that the page stays well under 1 MB with the voice, the eight photos and
  the logo in their own files beside it (`story.mp3`, `Background_*.jpg`,
  `ExperiencePoint_logo_light.png`), and the hooks the feedback board uses: its parts (every screen
  in exactly one) and opening any screen with made-up content.
- `qa-kit.mjs` tests the shared kits in `../../assets/kit/` in a simulated browser, against
  the real worker code with the fake database: the feedback kit (`feedback.js`, and the
  comment bar it loads only in feedback mode) and the Email this kit (`send.js`). It covers
  a normal visit (nothing else loads, nothing is recorded), the tester link and its code,
  remembering feedback mode per tab and turning it off, the first tip, pointing (the
  comment cursor, the outline, a click on a part or the whole screen, no drawing, moving a
  comment to another part while writing), posting straight to the worker with the context
  every comment carries (keys and codes removed, typed words never recorded, the file's Git
  fingerprint, the exact place of the part), noticing when a newer version of the page is live
  (at most one quiet look a minute, Refresh offered and never forced, no false alarm from a
  cache that still holds the old file), the posted moment, pins that follow their
  part, editing and deleting your own comments, words that are never lost (kept as they
  are typed, back after a reload, Cancel that asks first, a warning before leaving), waiting
  offline, sending on the way out and posting later, a comment an older kit couldn't post,
  one request per comment at a time, edits after a reload, two tabs and two tools, old
  draft slots, a delete while posting, a full browser storage,
  clearing your own list with a three-second hold (and every way a hold stops early)
  while the board keeps every comment, Done, a bad or retired link, phones, a
  file opened from a computer, the replay the board uses (the tool's sections, and finding
  each comment's part in the rebuilt screen: exact places, older comments by path and
  words, made-up content, parts that are gone or still drawing in, the tester's own scroll, undone
  for the next comment), keys that never
  reach the tool behind the bar, the Email this links and share sheet, and that the kit
  files are plain ASCII, never write HTML from strings and talk only to the pt worker.
- `qa-feedback-board.mjs` tests `../../feedback/index.html` (the feedback board) in a
  simulated browser, against the real worker code with the fake database and a fake GitHub
  history. It covers signing in with the team key, the overview grouped by the tool's own
  parts (read from the tool through a hidden frame), one comment at a time with Previous,
  Next and the arrow keys, the cards, the rebuilt screen (sandboxed, told which screen to
  open and which parts to find, the right version of the code) and its boxes (around the part
  where the rebuilt screen found it, older hand-drawn boxes moved onto their part, the spot
  the tester pointed at when the part is gone, none for the whole screen), new comments
  arriving on their own, refreshes that never disturb the reviewer, a tester-made address
  that can't reach the frame, Must, Should, Could and Ignore with the number keys, team notes and
  removing them, earlier versions with Then and Now and still open, reviews saved by the
  first board, Copy for AI (what goes in, in what order, what is left out, no names), the
  tester link and a new code, deleting, small screens, more than one tool, escaping, no
  dropdowns, and that the team key never travels in an address.
- `qa-throughline.mjs` tests `../../throughline/index.html` (the Throughline story page) in a
  simulated browser: the file loads nothing from outside pt but Google Fonts, stores nothing and
  makes no calls; all sixteen panels draw; each of the 22 screens the feedback board can open
  opens and names itself; typed shifts and names show as text and never run as HTML; the setup
  steps, the three mirror tools, the director's forecast and the sponsor report all play through;
  and the longest and emptiest text break nothing.

- `qa-holiday-bingo.mjs` tests `../../holiday-bingo-2026/index.html` (Workshop Bingo, the 30th holiday
  card) in a simulated browser, against the real worker code with the fake database. The card is built in
  Claude's design canvas and draws with a runtime kept in three files beside it, which the harness reads
  into the page. It covers the community card: the card opening itself for the first visitor (a long random
  key that is kept nowhere, the room's two open paths), no team panel with or without ?team, visitors adding
  moments and seeing each other's arrive without a reload, newest last, the 3-per-visitor limit, the link
  and word checks, what nobody can do from outside (hide, clear, set the room up again), a moment hidden on
  the worker (it leaves every card, and the row is kept), more than 29 moments (they fill card 1, then card
  2, the newest card shows first, arrows flip between them, the counter keeps the total), a moment of up to
  100 characters stored whole, the small card that opens over a square on hover or tap (the full moment, the
  short name and the organization, shown as text and never as HTML, with the name hidden on the square
  itself), the "Back to community card" link that appears after a first visit, the ?test address (the same
  page in a practice room, marked TEST COPY, with nothing reaching the real card), the card closing
  to new moments at midnight on January 1, 2027 in Toronto and staying readable, the keep-alive row, the
  canvas copy sending nothing, and every screen the feedback board rebuilds (the one-page coverage check
  can't load the runtime, so it skips that rule for this page).
- `qa-check.mjs` tests `../../check/index.html` (the network check) in a simulated browser with a made-up
  network and a made-up clock, so a slow connection costs the test no real time. It covers the file itself
  (reads only, nothing kept on the device, no HTML written from strings, the 256 KB sample beside it), a good
  connection from the first line to "ready for a room of 100" with exactly eleven reads, What was checked and
  its seven rows, both copy buttons, and every other answer with its advice: a slow line, a delay of a second
  or two and of several seconds, a connection dropping in and out, a network that blocks the worker (by
  failing, by never answering, and by a block page), a device that is not online, and an error on our side
  from the worker or from the database. It also covers fonts that do not load, a sample that cannot be
  fetched, Check again, two checks started at once, the room size from the address, every screen rebuilt for
  the feedback board without touching the network, and the page staying silent when the board frames it.
- `qa-sfyd.mjs` tests `../../speak-for-your-data/index.html` (Speak for Your Data) in a simulated
  browser, against the real worker code with the fake database. It covers starting an open session with
  an eight-letter code, a worker that does not gate the tool yet (no session starts), the survey link and
  its QR (decoded with jsQR), answering (a tap for the first question, exactly three picks for the second),
  the one row each answer writes, the page turning into the data, reloads and second screens, changing an
  answer, what the code alone can and cannot do, malformed rows under the open path, the Summary tab
  against the original sheet cell for cell, the Data tab, Copy, the CSV and HTML downloads, the Excel file
  (unzipped, checksums checked, every part parsed), a 400-person room, what one read costs, the polling
  cadence, the page off the published site, sample data with no network, every feedback screen, ending
  with undo, the way back to a running session, a wrong key, and the 7-day sweep.
- `qa-kit-coverage.mjs` checks the rules every page meets, on every page in the repo: the
  noindex tag, requests only to pt itself, the pt worker, Google Fonts and any analytics the
  page carries, the feedback kit's line, a feedback id no other page uses, and every screen in
  the tool's sections opening through restore() in a frame like the board's (the real kit and
  replay files, no storage, no cookies, no network). A page that uses the worker's sessions must
  also name its tool id as TOOL_ID, use one no other page uses, and have it on the
  GATED_TOOLS_DEFAULT line in `../pt-worker.js` (unless its OPEN_TOOLS list says why not), so a
  new tool's package carries that line and is tested as it will be committed. It also lists which pages carry analytics,
  as a record rather than a failure. Its EXEMPT list names the pages a rule doesn't apply to,
  with reasons; its NOT_YET list names the pages still coming up to a rule, which print TODO
  instead of FAIL. That list only shrinks: an entry that starts passing fails until it's taken
  off, and `--shrink` takes off every such entry and rewrites the file. Give it one file to
  check just that page, or a draft outside the repo with `--as <repo path>`.
  It ends with notes on the words on each screen it opened: the screens that run longer than
  usual (40 words on a participant's screen, 25 on a shared screen, 80 on any other, leaving out
  what people typed), and any small capital label sitting right above a heading. These are notes
  and never failures. They don't change the result or block a commit, and a screen can stay as it
  is when it reads well. `--words` lists every screen's count. The test's header comment is the
  home for the counts, and its KEPT_LABELS list names the labels that stay on purpose.
- `fake-db.mjs` is the shared fake database the worker, pair-poll and room-pulse suites use.
  It also counts the rows each request touches, so the worker suite can check what a read costs.

## Running them

One-time setup, from the repo root:

    npm install jsdom jsqr

Then, from anywhere in the repo:

    node _backend/tests/qa-worker.mjs
    node _backend/tests/qa-pyc.js
    node _backend/tests/qa-pair-poll.mjs
    node _backend/tests/qa-room-pulse.mjs
    node _backend/tests/qa-report-builder.mjs
    node _backend/tests/qa-kc-report-builder.mjs
    node _backend/tests/qa-ai-impact-ladder.mjs
    node _backend/tests/qa-kit.mjs
    node _backend/tests/qa-feedback-board.mjs
    node _backend/tests/qa-reimagination-lab.mjs
    node _backend/tests/qa-success-factors.mjs
    node _backend/tests/qa-icebreakers.mjs
    node _backend/tests/qa-two-truths.mjs
    node _backend/tests/qa-sfyd.mjs
    node _backend/tests/qa-good-call.mjs
    node _backend/tests/qa-throughline.mjs
    node _backend/tests/qa-first-contact.mjs
    node _backend/tests/qa-reimagination-lab-workshop.mjs
    node _backend/tests/qa-kit-coverage.mjs
    node _backend/tests/qa-kit-coverage.mjs field-tools/my-tool/index.html   (one page)
    node _backend/tests/qa-kit-coverage.mjs --shrink   (after bringing a page up to a rule)
    node _backend/tests/qa-kit-coverage.mjs --words    (every screen's word count)

Every line prints PASS or FAIL (qa-kit-coverage also prints TODO for a page still on its NOT_YET
list), and the process exits nonzero on any failure.

## The rule

Change the worker or any tool, run all suites, publish only on green. GitHub Actions enforces this: every push runs the suites, and a worker deploy happens only if they pass. Running them locally first just saves you a round trip.
If you add behavior, add a check for it. If a suite fails and you do not
understand why, the suite is right and the change is wrong until proven
otherwise.
