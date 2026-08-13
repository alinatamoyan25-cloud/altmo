import { useEffect } from 'react';

const fonts = [
  {
    id: 'cormorant',
    label: '1. Cormorant Garamond',
    desc: 'Утончённая антиквенная классика',
    family: "'Cormorant Garamond', serif",
    url: 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;1,400&display=swap',
  },
  {
    id: 'playfair',
    label: '2. Playfair Display',
    desc: 'Элегантный редакционный',
    family: "'Playfair Display', serif",
    url: 'https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;1,400&display=swap',
  },
  {
    id: 'libre',
    label: '3. Libre Baskerville',
    desc: 'Строгая книжная классика',
    family: "'Libre Baskerville', serif",
    url: 'https://fonts.googleapis.com/css2?family=Libre+Baskerville:ital,wght@0,400;1,400&display=swap',
  },
  {
    id: 'eb',
    label: '4. EB Garamond ★ сейчас',
    desc: 'Ренессансный рукописный',
    family: "'EB Garamond', serif",
    url: 'https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400;1,400&display=swap',
  },
  {
    id: 'lora',
    label: '5. Lora',
    desc: 'Мягкий современный антиква',
    family: "'Lora', serif",
    url: 'https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400;1,400&display=swap',
  },
  {
    id: 'spectral',
    label: '6. Spectral',
    desc: 'Редакционный, экранный',
    family: "'Spectral', serif",
    url: 'https://fonts.googleapis.com/css2?family=Spectral:ital,wght@0,400;1,400&display=swap',
  },
  {
    id: 'crimson',
    label: '7. Crimson Pro',
    desc: 'Изящный книжный антиква',
    family: "'Crimson Pro', serif",
    url: 'https://fonts.googleapis.com/css2?family=Crimson+Pro:ital,wght@0,400;1,400&display=swap',
  },
  {
    id: 'gfs',
    label: '8. GFS Didot',
    desc: 'Классический дидот, контраст штрихов',
    family: "'GFS Didot', serif",
    url: 'https://fonts.googleapis.com/css2?family=GFS+Didot&display=swap',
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
