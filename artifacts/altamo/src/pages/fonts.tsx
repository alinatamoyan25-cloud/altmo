import { useEffect } from 'react';

const fonts = [
  {
    id: 'marck',
    label: '1. Marck Script',
    desc: 'Изящный рукописный, кириллица',
    family: "'Marck Script', cursive",
    url: 'https://fonts.googleapis.com/css2?family=Marck+Script&display=swap',
  },
  {
    id: 'lobster',
    label: '2. Lobster',
    desc: 'Ретро-скрипт, плакатный',
    family: "'Lobster', cursive",
    url: 'https://fonts.googleapis.com/css2?family=Lobster&display=swap',
  },
  {
    id: 'bad',
    label: '3. Bad Script',
    desc: 'Небрежный рукописный, кириллица',
    family: "'Bad Script', cursive",
    url: 'https://fonts.googleapis.com/css2?family=Bad+Script&display=swap',
  },
  {
    id: 'neucha',
    label: '4. Neucha',
    desc: 'Живой рукописный, кириллица',
    family: "'Neucha', cursive",
    url: 'https://fonts.googleapis.com/css2?family=Neucha&display=swap',
  },
  {
    id: 'pacifico',
    label: '5. Pacifico',
    desc: 'Винтажный скрипт 1950-х',
    family: "'Pacifico', cursive",
    url: 'https://fonts.googleapis.com/css2?family=Pacifico&display=swap',
  },
  {
    id: 'underdog',
    label: '6. Underdog',
    desc: 'Декоративный плакатный, кириллица',
    family: "'Underdog', cursive",
    url: 'https://fonts.googleapis.com/css2?family=Underdog&display=swap',
  },
];

export default function FontsPage() {
  useEffect(() => {
    fonts.forEach((f) => {
      if (!document.querySelector(`link[href="${f.url}"]`)) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = f.url;
        document.head.appendChild(link);
      }
    });
  }, []);

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#1a160f',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '60px 24px',
      }}
    >
      <p
        style={{
          color: 'rgba(255,255,255,0.3)',
          letterSpacing: '0.25em',
          fontSize: '10px',
          textTransform: 'uppercase',
          marginBottom: '48px',
          fontFamily: 'system-ui',
        }}
      >
        Сравнение шрифтов — скажите агенту номер
      </p>

      {fonts.map((font, i) => (
        <div
          key={font.id}
          style={{
            width: '100%',
            maxWidth: '800px',
            borderTop: i === 0 ? '1px solid rgba(255,255,255,0.08)' : 'none',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            padding: '22px 32px',
            display: 'flex',
            alignItems: 'center',
            gap: '32px',
          }}
        >
          <div style={{ minWidth: '140px', flexShrink: 0 }}>
            <div
              style={{
                color: 'rgba(255,255,255,0.45)',
                fontSize: '9px',
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                fontFamily: 'system-ui',
                marginBottom: '3px',
              }}
            >
              {font.label}
            </div>
            <div
              style={{
                color: 'rgba(255,255,255,0.2)',
                fontSize: '9px',
                fontFamily: 'system-ui',
              }}
            >
              {font.desc}
            </div>
          </div>
          <div>
            <em
              style={{
                fontFamily: font.family,
                fontStyle: 'italic',
                fontSize: 'clamp(22px, 3.5vw, 38px)',
                color: '#f3eee5',
                lineHeight: 1.2,
              }}
            >
              Красота, пережившая время
            </em>
          </div>
        </div>
      ))}
    </div>
  );
}
