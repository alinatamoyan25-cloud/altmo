import {
  getProductDisplayName,
  getProductSeries,
  publicProducts,
} from "@/data/products";
import { proposedCatalogSequenceArticles } from "@/data/catalog-sequence-preview-order";
import { getCatalogImageSources } from "@/lib/catalog-image";

function normalizeArticle(article: string) {
  return article.replaceAll("Т", "T").replaceAll("Р", "P").toUpperCase();
}

const productsByArticle = new Map(
  publicProducts
    .filter((product) => product.article)
    .map((product) => [normalizeArticle(product.article!), product]),
);

const sequence = proposedCatalogSequenceArticles.map((article, index) => {
  const product = productsByArticle.get(normalizeArticle(article));
  if (!product) {
    throw new Error(`Предпросмотр: не найдена карточка ${article} на позиции ${index + 1}.`);
  }
  return { product, position: index + 1 };
});

export default function CatalogSequencePreview() {
  return (
    <main className="min-h-screen bg-[#f4f0e8] text-[#201c18]">
      <div className="mx-auto max-w-6xl px-3 pb-10 pt-5 sm:px-6 sm:pt-8">
        <header className="mb-5 border-b border-[#d9d1c4] pb-4">
          <p className="text-[10px] uppercase tracking-[0.2em] text-[#756b60]">
            ALTAMO · предварительный просмотр
          </p>
          <h1 className="mt-2 font-serif text-2xl leading-tight sm:text-4xl">
            Предложенная последовательность каталога
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#625a52] sm:text-sm">
            <span>{sequence.length} карточек</span>
            <span aria-hidden="true">·</span>
            <span>по две в ряд</span>
            <span aria-hidden="true">·</span>
            <span>порядок пока не утверждён</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#756b60] sm:text-sm">
            Первые четыре карточки Rosenthal Romance оставлены без изменений как якорь.
          </p>
        </header>

        <ol className="grid grid-cols-2 gap-x-2 gap-y-4 sm:gap-x-4 sm:gap-y-6">
          {sequence.map(({ product, position }) => {
            const productName = getProductDisplayName(product);
            const series = getProductSeries(product);
            const subtitle = [product.brand, series].filter(Boolean).join(" · ");
            const image = product.images[0]
              ? getCatalogImageSources(product.images[0])
              : null;
            const article = product.article ?? proposedCatalogSequenceArticles[position - 1];

            return (
              <li key={`${position}-${product.id}`} className="min-w-0">
                <article className="h-full overflow-hidden border border-[#d9d1c4] bg-[#fbf9f5]">
                  <div className="relative aspect-[4/5] bg-[#eee9df]">
                    {image ? (
                      <img
                        src={image.src}
                        srcSet={image.srcSet}
                        sizes="(max-width: 640px) 50vw, 580px"
                        alt={`${productName}${subtitle ? ` · ${subtitle}` : ""}`}
                        loading={position <= 4 ? "eager" : "lazy"}
                        decoding="async"
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <div
                        role="img"
                        aria-label={`Фото отсутствует для артикула ${article}`}
                        className="flex h-full flex-col items-center justify-center gap-2 px-3 text-center text-xs text-[#756b60]"
                      >
                        <span className="font-serif text-base">Фото отсутствует</span>
                        <span>Заглушка исходного просмотра</span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1 px-2.5 py-2.5 sm:px-3 sm:py-3">
                    <div className="flex items-center justify-between gap-2 text-[9px] uppercase tracking-[0.12em] text-[#756b60] sm:text-[10px]">
                      <span className="truncate">{subtitle || "ALTAMO"}</span>
                      <span className="shrink-0">{String(position).padStart(3, "0")}</span>
                    </div>
                    <h2 className="font-serif text-sm leading-snug sm:text-base">
                      {productName}
                    </h2>
                    <p className="text-[10px] tracking-wide text-[#625a52] sm:text-xs">
                      {article}
                    </p>
                  </div>
                </article>
              </li>
            );
          })}
        </ol>
      </div>
    </main>
  );
}
