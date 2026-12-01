import { useCallback, useEffect, useRef, useState } from "react";

/** Script-free, same-origin srcdoc so preview images can use the app's asset URLs.
 * Fit the whole letter to the page, including late-loading images and width changes.
 */
export function OrderEmailFrame({ html, title }: { html: string; title: string }) {
  const [height, setHeight] = useState(700);
  const observer = useRef<ResizeObserver | null>(null);

  const fitContent = useCallback((frame: HTMLIFrameElement) => {
    observer.current?.disconnect();
    const body = frame.contentDocument?.body;
    if (!body) return;
    const measure = () => setHeight(Math.ceil(body.getBoundingClientRect().height));
    measure();
    observer.current = new ResizeObserver(measure);
    observer.current.observe(body);
  }, []);

  useEffect(() => () => observer.current?.disconnect(), []);

  return (
    <iframe
      title={title}
      data-testid="iframe-order-email"
      srcDoc={html}
      // Tracking links may open a new tab; scripts, forms and top navigation remain blocked.
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      onLoad={event => fitContent(event.currentTarget)}
      className="block w-full border-0 bg-[#eee9df]"
      style={{ height }}
    />
  );
}
