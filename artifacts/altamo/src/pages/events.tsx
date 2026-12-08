import React from 'react';
import { Layout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Link } from 'wouter';

type EventItem = {
  id: string;
  title: string;
  date: string;
  type?: string;
  description?: string;
  image?: string;
};

// Add published events here; the page keeps the same layout for each entry.
const events: EventItem[] = [];

export default function Events() {
  return (
    <Layout>
      <div className="container mx-auto max-w-5xl px-4 py-12">
        <div className="mb-8 text-center">
          <span className="mb-4 block text-xs uppercase tracking-[0.3em] text-muted-foreground">
            Салон ALTAMO
          </span>
          <h1 className="mb-0 font-serif text-4xl md:text-5xl">Мероприятия</h1>
        </div>

        {events.length > 0 ? (
          <div className="space-y-12">
            {events.map(event => (
              <div
                key={event.id}
                className={`grid grid-cols-1 items-center gap-8 ${event.image ? 'md:grid-cols-2' : ''}`}
              >
                {event.image && (
                  <Link href={`/events/${event.id}`}>
                    <img
                      src={event.image}
                      alt={event.title}
                      className="aspect-[4/3] w-full object-cover"
                    />
                  </Link>
                )}
                <div className="flex flex-col items-start px-0 md:px-8">
                  {event.type && (
                    <span className="mb-4 text-xs uppercase tracking-widest text-muted-foreground">
                      {event.type}
                    </span>
                  )}
                  <Link href={`/events/${event.id}`}>
                    <h2 className="mb-4 cursor-pointer font-serif text-3xl transition-colors hover:text-muted-foreground">
                      {event.title}
                    </h2>
                  </Link>
                  <div className="mb-6 border-l-2 border-primary py-1 pl-4 text-sm uppercase tracking-widest">
                    {event.date}
                  </div>
                  {event.description && (
                    <p className="mb-8 max-w-xl font-light leading-relaxed text-muted-foreground">
                      {event.description}
                    </p>
                  )}
                  <Link href={`/events/${event.id}`}>
                    <Button variant="outline" className="h-12 rounded-none px-8 text-xs uppercase tracking-widest">
                      Подробнее
                    </Button>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <section className="flex min-h-[35vh] flex-col items-center justify-center px-4 py-10 text-center">
            <h2 className="mb-4 font-serif text-3xl font-normal text-foreground md:text-4xl">
              До скорой встречи
            </h2>
            <p className="max-w-xl font-light leading-relaxed text-muted-foreground md:text-lg">
              Здесь совсем скоро появится афиша наших лекций, мастер-классов и камерных встреч.
            </p>
          </section>
        )}
      </div>
    </Layout>
  );
}
