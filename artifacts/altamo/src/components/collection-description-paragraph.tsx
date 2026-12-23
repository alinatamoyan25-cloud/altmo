const SAFE_WIDOW_PAIR_MAX_CHARACTERS = 24;

type CollectionDescriptionParagraphProps = {
  text: string;
  className?: string;
};

function getSafeWidowPair(text: string) {
  const match = text.match(/^(.*\S)(\s+)(\S+)(\s+)(\S+)$/u);
  if (!match) return null;

  const [, prefix, separatorBeforePair, penultimateWord, wordSeparator, lastWord] = match;
  const pairLength = Array.from(`${penultimateWord}${wordSeparator}${lastWord}`).length;
  if (pairLength > SAFE_WIDOW_PAIR_MAX_CHARACTERS) return null;

  return {
    prefix,
    separatorBeforePair,
    penultimateWord,
    wordSeparator,
    lastWord,
  };
}

export function CollectionDescriptionParagraph({
  text,
  className,
}: CollectionDescriptionParagraphProps) {
  const widowPair = getSafeWidowPair(text);
  const paragraphClassName = ['collection-description-paragraph', className]
    .filter(Boolean)
    .join(' ');

  return (
    <p className={paragraphClassName}>
      {widowPair ? (
        <>
          {widowPair.prefix}
          {widowPair.separatorBeforePair}
          <span className="collection-description-widow-fallback">
            {widowPair.penultimateWord}
            {widowPair.wordSeparator}
            {widowPair.lastWord}
          </span>
        </>
      ) : text}
    </p>
  );
}
