import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CONTACT_MESSENGERS, CONTACT_METHODS, needsPhone, type ContactErrors } from '@/lib/contact-preference';
import {
  CheckoutChoiceIndicator,
  checkoutChoiceCardClass,
  checkoutChoiceLabelFocusClass,
} from '@/components/checkout-choice-indicator';

export type ContactChoice = { contactMethod?: 'phone' | 'email'; messenger?: string; phone: string };

type Props = {
  value: ContactChoice;
  deliveryMethod: string;
  errors: ContactErrors;
  onChange: (next: ContactChoice) => void;
};

const FieldError = ({ text }: { text?: string }) =>
  text ? <p role="alert" className="text-sm text-destructive">{text}</p> : null;

const optionClass = 'flex cursor-pointer items-start gap-3 border p-4 transition-colors';

export function CheckoutContactPreference({ value, deliveryMethod, errors, onChange }: Props) {
  const method = value.contactMethod;
  return (
    <div id="contact-preference" className="space-y-6" data-testid="checkout-contact-preference">
      <h3 id="contact-preference-title" className="font-serif text-2xl border-b border-border pb-4">Где вам удобнее общаться?</h3>
      <fieldset className="space-y-3" aria-labelledby="contact-preference-title">
        {CONTACT_METHODS.map(([id, label]) => (
          <label
            key={id}
            className={`${optionClass} ${checkoutChoiceCardClass(method === id)} ${checkoutChoiceLabelFocusClass}`}
          >
            <input
              type="radio"
              name="contactMethod"
              value={id}
              required
              checked={method === id}
              onChange={() => onChange({ ...value, contactMethod: id })}
              data-testid={`radio-contact-${id}`}
              className="sr-only"
            />
            <CheckoutChoiceIndicator selected={method === id} />
            <span className="block font-medium">{label}</span>
          </label>
        ))}
        <FieldError text={errors.contactMethod} />
      </fieldset>

      {needsPhone(method, deliveryMethod) && (
        <div className="space-y-2">
          <Label htmlFor="phone" className="text-xs uppercase tracking-widest text-muted-foreground">
            {method === 'phone' ? 'Телефон *' : 'Телефон для службы доставки *'}
          </Label>
          <Input
            id="phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            required
            value={value.phone}
            onChange={(event) => onChange({ ...value, phone: event.target.value })}
            data-testid="input-contact-phone"
            className="rounded-none h-12 bg-transparent border-border"
          />
          <FieldError text={errors.phone} />
        </div>
      )}

      {method === 'phone' && (
        <fieldset className="space-y-3">
          <legend className="text-xs uppercase tracking-widest text-muted-foreground">Мессенджер *</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-3 pt-3">
            {CONTACT_MESSENGERS.map(([id, label]) => (
              <label
                key={id}
                className={`inline-flex min-h-11 cursor-pointer items-center gap-3 border px-3 py-2 text-sm transition-colors ${checkoutChoiceCardClass(value.messenger === id)} ${checkoutChoiceLabelFocusClass}`}
              >
                <input
                  type="radio"
                  name="messenger"
                  value={id}
                  required
                  checked={value.messenger === id}
                  onChange={() => onChange({ ...value, messenger: id })}
                  data-testid={`radio-contact-messenger-${id}`}
                  className="sr-only"
                />
                <CheckoutChoiceIndicator selected={value.messenger === id} />
                {label}
              </label>
            ))}
          </div>
          <FieldError text={errors.messenger} />
        </fieldset>
      )}
    </div>
  );
}
