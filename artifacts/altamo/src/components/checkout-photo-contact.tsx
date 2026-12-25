import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  PHOTO_CONTACT_METHODS,
  PHOTO_MESSAGE_LIMIT,
  VISIBLE_PHOTO_MESSENGERS,
  type PhotoContactErrors,
} from "@/lib/photo-contact";

export type CheckoutPhotoContactValue = {
  contactMethod?: "phone" | "email";
  /** Set only once the buyer edits it; until then the order contact is shown. */
  phone?: string;
  email?: string;
  messenger?: string;
  message: string;
};

type Props = {
  value: CheckoutPhotoContactValue;
  contactValue: string;
  errors: PhotoContactErrors;
  onChange: (next: CheckoutPhotoContactValue) => void;
};

const FieldError = ({ text }: { text?: string }) =>
  text ? <p role="alert" className="text-sm text-destructive">{text}</p> : null;

/** The contact fields of the product card's photo request, inline in checkout. */
export function CheckoutPhotoContact({ value, contactValue, errors, onChange }: Props) {
  const method = value.contactMethod;
  return (
    <div className="space-y-4" data-testid="checkout-photo-contact">
      <fieldset className="space-y-3">
        <legend className="text-sm">Как с вами удобнее связаться?</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2 pt-3">
          {PHOTO_CONTACT_METHODS.map(([id, label]) => (
            <label key={id} className="inline-flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="radio"
                name="checkout-photo-method"
                value={id}
                checked={method === id}
                onChange={() => onChange({ ...value, contactMethod: id, messenger: undefined })}
                data-testid={`radio-checkout-photo-${id}`}
                className="h-4 w-4 accent-primary"
              />
              {label}
            </label>
          ))}
        </div>
        <FieldError text={errors.contactMethod} />
      </fieldset>

      {method && (
        <div className="space-y-2">
          <Input
            type={method === "email" ? "email" : "tel"}
            value={contactValue}
            onChange={(event) => onChange({ ...value, [method]: event.target.value })}
            autoComplete="off"
            placeholder={method === "phone" ? "Номер телефона" : "Электронная почта"}
            aria-label={method === "phone" ? "Номер телефона для фотографий" : "Электронная почта для фотографий"}
            data-testid="input-checkout-photo-contact"
            className="h-12 rounded-lg px-3 bg-transparent"
          />
          <FieldError text={errors.contactValue} />
        </div>
      )}

      {method === "phone" && (
        <fieldset className="space-y-3">
          <legend className="text-sm">Куда вам удобнее получить фотографии?</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2 pt-3">
            {VISIBLE_PHOTO_MESSENGERS.map(([id, label]) => (
              <label key={id} className="inline-flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="checkout-photo-messenger"
                  value={id}
                  checked={value.messenger === id}
                  onChange={() => onChange({ ...value, messenger: id })}
                  data-testid={`radio-checkout-photo-messenger-${id}`}
                  className="h-4 w-4 accent-primary"
                />
                {label}
              </label>
            ))}
          </div>
          <FieldError text={errors.messenger} />
        </fieldset>
      )}

      <Textarea
        value={value.message}
        maxLength={PHOTO_MESSAGE_LIMIT}
        onChange={(event) => onChange({ ...value, message: event.target.value })}
        placeholder="Что бы вы хотели рассмотреть подробнее? (необязательно)"
        aria-label="Что бы вы хотели рассмотреть подробнее?"
        data-testid="input-checkout-photo-message"
        className="min-h-24 resize-y rounded-lg px-3 py-3 bg-transparent"
      />
    </div>
  );
}
