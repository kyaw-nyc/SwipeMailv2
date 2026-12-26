import type { Email } from '../lib/types'

const MIN = 60_000
const HOUR = 60 * MIN

type Seed = Omit<Email, 'id' | 'messageId' | 'unreadIds' | 'receivedAt' | 'attachments' | 'threadCount'> & {
  ago: number
  attachments?: Email['attachments']
  threadCount?: number
}

const SEEDS: Seed[] = [
  {
    from: { name: 'Maya Rodriguez', email: 'maya@northwind.example' },
    subject: 'Design review moved to Thursday',
    label: 'Work',
    ago: 12 * MIN,
    threadCount: 4,
    attachments: [
      { name: 'onboarding-v3.fig', size: '4.2 MB' },
      { name: 'review-agenda.pdf', size: '88 KB' },
    ],
    body: [
      'Hi team,',
      'The design review is moving to Thursday at 2pm so we can include the new onboarding flow. Wednesday was too tight for the illustration pass.',
      'Please add your screens to the shared file by Wednesday night. If you only have rough frames, that is fine. I would rather see something unfinished than nothing.',
      'I have attached the agenda. We will start with onboarding, then settings, and leave the last fifteen minutes for open questions.',
      'Thanks,\nMaya',
    ],
  },
  {
    from: { name: 'Stackyard CI', email: 'builds@stackyard.example' },
    subject: 'Build #4812 failed on main',
    label: 'Updates',
    ago: 34 * MIN,
    body: [
      'The build for commit 9f3c2ab on main failed after 3m 41s.',
      'Failed step: test (unit). 2 of 318 tests failed.',
      'swipe-threshold.test.ts › commits a swipe when velocity is above the threshold\nswipe-threshold.test.ts › springs back when released under the threshold',
      'Last passing build: #4811, 52 minutes ago.',
    ],
  },
  {
    from: { name: 'Dad', email: 'tomas.h@family.example' },
    subject: 'Flight details for the 14th',
    label: 'Personal',
    ago: 1 * HOUR + 10 * MIN,
    attachments: [{ name: 'itinerary.pdf', size: '212 KB' }],
    body: [
      'Booked it. We land at 4:35pm on the 14th, terminal 2.',
      'No need to pick us up, we will take the train in. Your mother wants to know if we should bring the big suitcase or if you still have the winter coats from last time.',
      'Itinerary attached in case the times change.',
      'Love, Dad',
    ],
  },
  {
    from: { name: 'The Weekly Kerning', email: 'hello@weeklykerning.example' },
    subject: 'Issue 212: Why every app looks the same now',
    label: 'Newsletters',
    ago: 2 * HOUR,
    body: [
      'This week: the slow convergence of interface design, and three teams quietly pushing against it.',
      'Open any five productivity apps and you will find the same sidebar, the same grey, the same rounded rectangle. That is not laziness. Shared component libraries made good-enough design nearly free, and good-enough is hard to argue with.',
      'But sameness has a cost. When everything looks alike, nothing tells you what an app is for. The teams in this issue each picked one interaction and built the whole product around it.',
      'Also inside: a variable font that reacts to scroll speed, and a reader question about dark mode contrast.',
    ],
  },
  {
    from: { name: 'Harbor Bank', email: 'statements@harborbank.example' },
    subject: 'Your December statement is ready',
    label: 'Receipts',
    ago: 3 * HOUR,
    body: [
      'Your statement for the period ending December 24 is now available in online banking.',
      'For your security we never include account details in email. Sign in from the app or by typing our address into your browser to view it.',
      'You are receiving this because paperless statements are turned on for your account.',
    ],
  },
  {
    from: { name: 'Jonas Lindqvist', email: 'jonas@northwind.example' },
    subject: 'Re: Q1 roadmap draft, two concerns',
    label: 'Work',
    ago: 4 * HOUR,
    threadCount: 7,
    body: [
      'Read through the draft last night. Mostly agree, two things I would push on.',
      'First, the mobile rewrite is scoped as six weeks, and I think that assumes the API work lands on time. It has slipped twice. I would either add buffer or cut offline mode from the first release.',
      'Second, there is nothing here about onboarding, and that is where we lose most people. Even a small fix would move more than anything else on the list.',
      'Happy to talk it through tomorrow if easier.',
      'Jonas',
    ],
  },
  {
    from: { name: 'Parcelwise', email: 'tracking@parcelwise.example' },
    subject: 'Out for delivery: arriving today by 8pm',
    label: 'Updates',
    ago: 5 * HOUR,
    body: [
      'Good news, your parcel is on the van.',
      'Estimated delivery: today between 4pm and 8pm. No signature needed. If nobody is home the driver will leave it in your chosen safe place.',
      'Order: mechanical keyboard switches (pack of 90).',
    ],
  },
  {
    from: { name: 'Priya Nair', email: 'priya.nair@mail.example' },
    subject: 'Dinner Saturday?',
    label: 'Personal',
    ago: 6 * HOUR,
    threadCount: 2,
    body: [
      'Are you around Saturday? A few of us are trying the new noodle place on Canal, the one with the queue.',
      'Thinking 7:30. Leila says if we get there by 7 we skip the worst of it.',
      'Let me know and I will add you to the booking.',
    ],
  },
  {
    from: { name: 'Loop Calendar', email: 'invites@loopcal.example' },
    subject: 'Invitation: 1:1 with Sam, Monday 10:00',
    label: 'Work',
    ago: 8 * HOUR,
    body: [
      'Sam Okafor invited you to an event.',
      '1:1 with Sam\nMonday, 10:00 to 10:30\nRoom: Fern (3rd floor) or video link',
      'Note from Sam: moving this from Friday since half the team is out. Bring the hiring doc if you have had a chance to look.',
    ],
  },
  {
    from: { name: 'Greenhouse Coffee', email: 'orders@greenhousecoffee.example' },
    subject: 'Receipt for your order #20418',
    label: 'Receipts',
    ago: 26 * HOUR,
    attachments: [{ name: 'receipt-20418.pdf', size: '41 KB' }],
    body: [
      'Thanks for your order.',
      '1 × Ethiopia Guji, 340g, whole bean\n1 × Paper filters (100)\nShipping: free',
      'Your beans are roasted on Tuesday and ship the same day. A PDF receipt is attached.',
    ],
  },
  {
    from: { name: 'Figpad', email: 'notifications@figpad.example' },
    subject: 'Aiko commented on “Onboarding v3”',
    label: 'Updates',
    ago: 28 * HOUR,
    threadCount: 3,
    body: [
      'Aiko Tanaka left a comment on frame “Step 2, connect account”.',
      '“The permission copy is doing a lot of work here. Can we split it into two lines and move the why above the button?”',
      'Reply in the file to keep the thread together.',
    ],
  },
  {
    from: { name: 'Sam Okafor', email: 'sam@northwind.example' },
    subject: 'Can you review my PR before end of day?',
    label: 'Work',
    ago: 30 * HOUR,
    body: [
      'It is the undo stack change. About 200 lines, most of it tests.',
      'The one part I am unsure about is how long we keep an action undoable. I went with the whole session, but there is an argument for a time limit.',
      'No rush if you are heads down, tomorrow morning works too.',
    ],
  },
  {
    from: { name: 'Lumen Fitness', email: 'billing@lumenfitness.example' },
    subject: 'Your membership renews in 7 days',
    label: 'Receipts',
    ago: 50 * HOUR,
    body: [
      'This is a reminder that your annual membership renews on January 2.',
      'You do not need to do anything to keep your membership. To change your plan or cancel, visit Membership in the app before the renewal date.',
    ],
  },
  {
    from: { name: 'The Long Read', email: 'sunday@longread.example' },
    subject: 'Sunday edition: the quiet return of the personal website',
    label: 'Newsletters',
    ago: 54 * HOUR,
    body: [
      'For a decade the advice was simple: go where the audience is. Now a growing number of writers, designers and programmers are going home instead.',
      'This week we talk to five people who moved their work back to a site they own, what they gave up, and what surprised them.',
      'Plus: a short history of the guestbook, and the best things we read this week.',
    ],
  },
]

/** A fresh fake inbox, timestamped relative to now so the "2h ago" labels stay true. */
export function createFakeInbox(now = Date.now()): Email[] {
  return SEEDS.map(({ ago, attachments = [], threadCount = 1, ...rest }, index) => ({
    ...rest,
    id: `fake-${index + 1}`,
    messageId: `fake-${index + 1}-m`,
    unreadIds: [`fake-${index + 1}-m`],
    receivedAt: now - ago,
    attachments,
    threadCount,
  }))
}
