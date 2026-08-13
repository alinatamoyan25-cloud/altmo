import { useEffect } from "react";

const fonts = [
  {
    id: "cormorant",
    label: "1. Cormorant Garamond",
    desc: "Утончённая антиквенная классика",
    family: "'Cormorant Garamond', serif",
    googleUrl:
      "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,600;1,400;1,600&display=swap",
  },
  {
    id: "playfair",
    label: "2. Playfair Display",
    desc: "Элегантный редакционный",
    family: "'Playfair Display', serif",
    googleUrl:
      "https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,700;1,400;1,700&display=swap",
  },
  {
    id: "libre",
    label: "3. Libre Baskerville",
    desc: "Строгая книжная классика",
    family: "'Libre Baskerville', serif",
    googleUrl:
      "https://fonts.googleapis.com/css2?family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&display=swap",
  },
  {
    id: "eb",
    label: "4. EB Garamond ★ сейчас",
    desc: "Ренессансный рукописный",
    family: "'EB Garamond', serif",
    googleUrl:
      "https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400;0,600;1,400;1,600&display=swap",
  },
  {
    id: "lora",
    label: "5. Lora",
    desc: "Мягкий современный антиква",
    family: "'Lora', serif",
    googleUrl:
      "https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400;0,600;1,400;1,600&display=swap",
  },
  {
    id: "spectral",
    label: "6. Spectral",
    desc: "Редакционный, экранный",
    family: "'Spectral', serif",
    googleUrl:
      "https://fonts.googleapis.com/css2?family=Spectral:ital,wght@0,400;0,600;1,400;1,600&display=swap",
  },
  {
    id: "crimson",
    label: "7. Crimson Pro",
    desc: "Изящный книжный антиква",
    family: "'Crimson Pro', serif",
    googleUrl:
      "https://fonts.googleapis.com/css2?family=Crimson+Pro:ital,wght@0,400;0,600;1,400;1,600&display=swap",
  },
  {
    id: "gfs",
    label: "8. GFS Didot",
    desc: "Классический дидот, контраст штрихов",
    family: "'GFS Didot', serif",
    googleUrl:
      "https://fonts.googleapis.com/css2?family=GFS+Didot&display=swap",
  },
];

export default function FontComparison() {
  useEffect(() => {
    fonts.forEach((f) => {
      if (!document.querySelector(`link[href="${f.googleUrl}"]`)) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = f.googleUrl;
        document.head.appendChild(link);
      }
    });
  }, []);

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#1a160f",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "48px 24px",
        gap: "0",
      }}
    >
      <p
        style={{
          color: "rgba(255,255,255,0.35)",
          letterSpacing: "0.25em",
          fontSize: "10px",
          textTransform: "uppercase",
          marginBottom: "48px",
          fontFamily: "system-ui",
        }}
      >
        Сравнение шрифтов — «Красота, пережившая время»
      </p>

      {fonts.map((font, i) => (
        <div
          key={font.id}
          style={{
            width: "100%",
            maxWidth: "860px",
            borderTop: i === 0 ? "1px solid rgba(255,255,255,0.08)" : "none",
            borderBottom: "1px solid rgba(255,255,255,0.08)",
            padding: "20px 40px",
            display: "flex",
            alignItems: "center",
            gap: "40px",
          }}
        >
          {/* Label */}
          <div style={{ minWidth: "160px" }}>
            <div
              style={{
                color: "rgba(255,255,255,0.5)",
                fontSize: "10px",
                letterSpacing: "0.2em",
                textTransform: "uppercase",
                fontFamily: "system-ui",
                marginBottom: "3px",
              }}
            >
              {font.label}
            </div>
            <div
              style={{
                color: "rgba(255,255,255,0.25)",
                fontSize: "9px",
                fontFamily: "system-ui",
                letterSpacing: "0.05em",
              }}
            >
              {font.desc}
            </div>
          </div>

          {/* Heading preview */}
          <div style={{ flex: 1 }}>
            <span
              style={{
                fontFamily: font.family,
                fontSize: "clamp(24px, 3vw, 40px)",
                color: "#f3eee5",
                lineHeight: 1.2,
                letterSpacing: "-0.01em",
              }}
            >
              Красота,{" "}
              <em style={{ fontStyle: "italic" }}>пережившая</em>{" "}
              время
            </span>
          </div>
        </div>
      ))}

      <p
        style={{
          color: "rgba(255,255,255,0.2)",
          fontSize: "9px",
          fontFamily: "system-ui",
          letterSpacing: "0.15em",
          marginTop: "40px",
          textTransform: "uppercase",
        }}
      >
        Скажите агенту, какой вариант выбрать
      </p>
    </div>
  );
}
