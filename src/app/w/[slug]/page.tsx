import Link from "next/link";
import { CoupleName } from "@/components/couple-name";
import { isDemoMode } from "@/infrastructure/config";
import { listPublishedEventsBySlug } from "@/modules/events/repository";
import { formatEventDate, formatEventTime } from "@/modules/events/time";

const demoEvents = [
  {
    day: "11",
    month: "DEC",
    date: "Friday, December 11",
    time: "4:00 PM – 8:00 PM",
    name: "Mehendi & Welcome Evening",
    venue: "The Courtyard, Jaipur",
    attire: "Garden festive · Jewel tones",
    description:
      "An easy afternoon of henna, family, and a first toast to the celebrations ahead.",
  },
  {
    day: "12",
    month: "DEC",
    date: "Saturday, December 12",
    time: "4:30 PM – 9:00 PM",
    name: "Wedding Ceremony",
    venue: "Anand Bagh, Jaipur",
    attire: "Traditional festive · Warm colors",
    description:
      "Join us beneath the garden pavilion as we exchange our vows with the people we love.",
  },
  {
    day: "13",
    month: "DEC",
    date: "Sunday, December 13",
    time: "7:30 PM onwards",
    name: "The Wedding Reception",
    venue: "The Oberoi, Jaipur",
    attire: "Formal Indian or black tie",
    description:
      "Dinner, music, and one more evening together to celebrate our new beginning.",
  },
];

type Celebration = {
  id: string;
  day: string;
  month: string;
  date: string;
  time: string;
  name: string;
  venue: string;
  mapUrl: string | null;
  attire: string;
  description: string;
};

const travelNotes = [
  {
    number: "01",
    title: "Getting here",
    text: "Jaipur International Airport is about 35 minutes from the city centre. We recommend arranging a cab before you arrive.",
  },
  {
    number: "02",
    title: "Where to stay",
    text: "A small group of rooms is held near the old city. Please check your invitation for the booking details shared with your household.",
  },
  {
    number: "03",
    title: "A little note",
    text: "December days are sunny and evenings can be cool. Bring a light wrap for the outdoor celebrations.",
  },
];

const faqs = [
  {
    question: "Do I need an account to RSVP?",
    answer:
      "No guest account is needed. Open the invitation link shared with your household to see the events you are invited to.",
  },
  {
    question: "Can I bring children?",
    answer:
      "Your invitation includes the guests in your household and the events planned for them. Please use your invitation if you have a question about your party.",
  },
  {
    question: "Where can I find event details?",
    answer:
      "The itinerary below has the sample schedule and venue information. Household invitations can include more specific event details.",
  },
];

export default async function WeddingSite({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const demoMode = isDemoMode();
  let liveWedding: { name: string; slug: string } | null = null;
  let liveEvents: Awaited<ReturnType<typeof listPublishedEventsBySlug>> = null;
  if (!demoMode) {
    try {
      liveEvents = await listPublishedEventsBySlug(slug);
      liveWedding = liveEvents?.wedding ?? null;
    } catch {
      liveEvents = null;
    }
  }
  const events: Celebration[] = demoMode
    ? demoEvents.map((event, index) => ({ ...event, id: `demo-${index}`, mapUrl: null }))
    : (liveEvents?.events.map((event) => ({
        id: event._id.toHexString(),
        day: new Intl.DateTimeFormat("en-IN", { timeZone: event.timeZone, day: "2-digit" }).format(event.startAt),
        month: new Intl.DateTimeFormat("en-IN", { timeZone: event.timeZone, month: "short" }).format(event.startAt).toUpperCase(),
        date: formatEventDate(event.startAt, event.timeZone),
        time: `${formatEventTime(event.startAt, event.timeZone)}${event.endAt ? ` – ${formatEventTime(event.endAt, event.timeZone)}` : ""}`,
        name: event.name,
        venue: [event.venue?.name, event.venue?.address].filter(Boolean).join(", ") || "Venue to be announced",
        mapUrl: event.venue?.mapUrl ?? null,
        attire: event.guestInstructions ?? "",
        description: event.description ?? "",
      })) ?? []);
  const publicCoupleName = liveWedding?.name ?? "Wedding celebration";
  const liveStart = liveEvents?.events[0];
  const liveEnd = liveEvents?.events.at(-1);
  const liveDateRange = liveStart
    ? `${formatEventDate(liveStart.startAt, liveStart.timeZone)}${liveEnd && liveEnd._id.toHexString() !== liveStart._id.toHexString() ? ` — ${formatEventDate(liveEnd.startAt, liveEnd.timeZone)}` : ""}`
    : "Celebration details coming soon";
  const livePlaces = liveEvents?.events
    .map((event) => event.venue?.address || event.venue?.name)
    .filter((place): place is string => Boolean(place));
  const livePlaceSummary = livePlaces?.length
    ? [...new Set(livePlaces)].join(" · ")
    : "Venue details coming soon";

  return (
    <div className="wedding-site">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="wedding-header">
        <Link
          href={`/w/${slug}`}
          className="wedding-wordmark"
          aria-label="TheGather wedding home"
        >
          <span className="wedding-logo-mark" aria-hidden="true">
            g
          </span>
          <span>
            <strong>TheGather</strong>
            <small>THE WEDDING OF {publicCoupleName.toUpperCase()}</small>
          </span>
        </Link>
        <nav className="wedding-navigation" aria-label="Wedding website">
          <a href="#story">Our story</a>
          <a href="#celebrations">Itinerary</a>
          <a href="#travel">Travel</a>
          <a href="#memories">Photo album</a>
        </nav>
        <Link className="wedding-header-cta" href="/i/demo-invitation">
          Find your invitation <span aria-hidden="true">↗</span>
        </Link>
      </header>

      <main id="main-content">
        <section className="wedding-hero" aria-labelledby="wedding-title">
          <div className="wedding-hero-shade" />
          <div className="wedding-hero-content">
            <p className="wedding-overline">
              <span /> {liveWedding ? "A CELEBRATION IN THE MAKING" : "JAIPUR · SAVE THE DATE"} <span />
            </p>
            <h1 id="wedding-title">
              The Wedding of
              <span>
              <CoupleName name={publicCoupleName} />
              </span>
            </h1>
            <p className="wedding-hero-date">{liveWedding ? liveDateRange : "December 11–13, 2026"}</p>
            <p className="wedding-hero-place">
              {liveWedding ? livePlaceSummary : "Anand Bagh & The Oberoi · Jaipur, India"}
            </p>
            <p className="wedding-hero-note">
              With full hearts, we invite you to join our families for a few
              days of celebration, good food, and memories we will carry with
              us.
            </p>
            <div className="wedding-hero-actions">
              <a
                className="wedding-button wedding-button-light"
                href="#invitation"
              >
                Find your invitation <span aria-hidden="true">↓</span>
              </a>
              <a
                className="wedding-button wedding-button-ghost"
                href="#celebrations"
              >
                Explore the itinerary <span aria-hidden="true">↘</span>
              </a>
            </div>
          </div>
          <a className="wedding-scroll-cue" href="#story">
            SCROLL TO DISCOVER <span aria-hidden="true">⌄</span>
          </a>
        </section>

        <section
          className="invitation-band"
          id="invitation"
          aria-labelledby="invitation-title"
        >
          <div className="invitation-copy">
            <p className="section-overline">A NOTE FOR OUR GUESTS</p>
            <h2 id="invitation-title">Your invitation, all in one place.</h2>
            <p>
              Open the personal link shared with your household to see your
              event details. Please reply directly to your host to RSVP.
            </p>
          </div>
          <div className="invitation-action">
            <Link
              className="wedding-button wedding-button-primary"
              href="/i/demo-invitation"
            >
              Preview the sample invitation <span aria-hidden="true">→</span>
            </Link>
            <small>Demo preview · invitation lookup is not connected yet</small>
          </div>
        </section>

        <section
          className="story-section wedding-section"
          id="story"
          aria-labelledby="story-title"
        >
          <div
            className="story-photo"
            role="img"
            aria-label="Jaipur palace arch overlooking the gardens"
          />
          <div className="story-copy">
            <p className="section-overline">OUR LETTER OF GRATITUDE</p>
            <h2 id="story-title">A little bit of home, a lot of heart.</h2>
            <p>
              From the busy lanes of Jaipur to quiet evenings in the garden, our
              story has always been made brighter by the people around us.
              Having you here to celebrate means more than we can say.
            </p>
            <p>
              We hope these days bring old friends together, make room for new
              memories, and give our families one more reason to gather.
            </p>
            <p className="story-signoff">
              With love, <span><CoupleName name={publicCoupleName} /></span>
            </p>
          </div>
        </section>

        <section
          className="celebrations-section"
          id="celebrations"
          aria-labelledby="celebrations-title"
        >
          <div className="section-heading">
            <p className="section-overline">{liveWedding ? "THE PUBLISHED WEDDING ITINERARY" : "DECEMBER 11 — 13 · JAIPUR"}</p>
            <h2 id="celebrations-title">The celebrations</h2>
            <p>Three days together, each with its own little rhythm.</p>
          </div>
          <div className="celebration-list">
            {events.map((event, index) => (
              <article className="celebration-card" key={event.id}>
                <div className="celebration-number">
                  <span>DAY</span>
                  <strong>{event.day}</strong>
                  <span>{event.month}</span>
                </div>
                <div className="celebration-copy">
                  <p className="section-overline">
                    {event.date} <span>·</span> {event.time}
                  </p>
                  <h3>{event.name}</h3>
                  <p>{event.description}</p>
                  <div className="celebration-meta">
                    <span>
                      <b>VENUE</b>
                      {event.mapUrl ? <a href={event.mapUrl} target="_blank" rel="noreferrer">{event.venue}</a> : event.venue}
                    </span>
                    {event.attire ? <span>
                      <b>GUEST NOTES</b>
                      {event.attire}
                    </span> : null}
                  </div>
                </div>
                <span className="celebration-index">0{index + 1}</span>
              </article>
            ))}
          </div>
          {events.length === 0 ? (
            <p className="sample-note">No events have been published to this itinerary yet.</p>
          ) : demoMode ? (
            <p className="sample-note">Sample itinerary · Your invitation shows the events selected for your household.</p>
          ) : null}
        </section>

        <section
          className="travel-section"
          id="travel"
          aria-labelledby="travel-title"
        >
          <div className="section-heading travel-heading">
            <p className="section-overline">A FEW USEFUL DETAILS</p>
            <h2 id="travel-title">Make yourself at home.</h2>
            <p>We’re looking forward to welcoming you to Jaipur.</p>
          </div>
          <div className="travel-grid">
            {travelNotes.map((note) => (
              <article className="travel-card" key={note.number}>
                <span>{note.number}</span>
                <h3>{note.title}</h3>
                <p>{note.text}</p>
              </article>
            ))}
          </div>
          <a
            className="map-link"
            href="https://maps.google.com/?q=Jaipur+India"
            target="_blank"
            rel="noreferrer"
          >
            Explore Jaipur <span aria-hidden="true">↗</span>
          </a>
        </section>

        <section
          className="memories-section"
          id="memories"
          aria-labelledby="memories-title"
        >
          <div className="memories-copy">
            <p className="section-overline">COLLECTIVE MEMORIES</p>
            <h2 id="memories-title">The best moments are the ones we share.</h2>
            <p>
              We’re making space for the little in-between moments, too. Visit
              the shared album to see the collection and add your own photos.
            </p>
            {demoMode ? (
              <>
                <Link
                  className="wedding-button wedding-button-light"
                  href="/album/demo-album"
                >
                  Open the sample album <span aria-hidden="true">→</span>
                </Link>
                <small>Demo preview · uploads are disabled</small>
              </>
            ) : (
              <small>Use the album link or scan the QR code shared by your hosts.</small>
            )}
          </div>
          <div className="memory-collage" aria-hidden="true">
            <div className="memory-tile memory-tile-one">
              <span>THE LITTLE DETAILS</span>
            </div>
            <div className="memory-tile memory-tile-two">
              <span>TOGETHER, ALWAYS</span>
            </div>
            <div className="memory-tile memory-tile-three">
              <span>JAIPUR IN DECEMBER</span>
            </div>
          </div>
        </section>

        <section
          className="faq-section wedding-section"
          aria-labelledby="faq-title"
        >
          <div className="faq-intro">
            <p className="section-overline">GOOD TO KNOW</p>
            <h2 id="faq-title">A few questions, answered.</h2>
          </div>
          <div className="faq-list">
            {faqs.map((faq) => (
              <details className="faq-item" key={faq.question}>
                <summary>
                  {faq.question}
                  <span aria-hidden="true">+</span>
                </summary>
                <p>{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="wedding-footer">
        <Link
          href={`/w/${slug}`}
          className="wedding-wordmark wedding-footer-brand"
        >
          <span className="wedding-logo-mark" aria-hidden="true">
            g
          </span>
          <span>
            <strong>TheGather</strong>
            <small>MADE FOR THE MOMENTS THAT BRING US TOGETHER</small>
          </span>
        </Link>
        <p><CoupleName name={publicCoupleName} /></p>
        <p className="wedding-demo-footnote">
          Demo wedding website · sample details and placeholder interactions
        </p>
      </footer>
    </div>
  );
}
