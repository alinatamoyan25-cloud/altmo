type CheckoutChoiceIndicatorProps = {
  selected: boolean;
};

export const checkoutChoiceCardClass = (selected: boolean) =>
  selected
    ? 'border-foreground/50 bg-muted/40'
    : 'border-border hover:border-foreground/40 hover:bg-muted/30';

export const checkoutChoiceLabelFocusClass =
  'focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary';

export function CheckoutChoiceIndicator({ selected }: CheckoutChoiceIndicatorProps) {
  return (
    <span
      aria-hidden="true"
      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
        selected ? 'border-foreground text-foreground' : 'border-muted-foreground/70 text-muted-foreground'
      }`}
    >
      {selected && <span className="h-2 w-2 rounded-full bg-current" />}
    </span>
  );
}
