import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import type { Product } from "@/data/products";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Link } from "wouter";

const photoRequestSchema = z.object({
  name: z.string().trim().min(1, "Укажите ваше имя").max(120, "Имя слишком длинное"),
  contactMethod: z.enum(["phone", "email"] as const, {
    error: "Выберите способ связи",
  }),
  contactValue: z.string().trim().min(1, "Укажите контактные данные").max(254, "Слишком длинное значение"),
  messenger: z.enum(["telegram", "whatsapp", "max"] as const, {
    error: "Выберите мессенджер",
  }).optional(),
  message: z.string().trim().max(1000, "Сообщение должно быть короче 1000 символов").optional(),
  consent: z.boolean().refine((value) => value, "Необходимо дать согласие на обработку персональных данных"),
}).superRefine((values, context) => {
  if (values.contactMethod === "email" && !z.string().email().safeParse(values.contactValue).success) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["contactValue"],
      message: "Укажите корректный адрес электронной почты",
    });
  }

  if (values.contactMethod === "phone") {
    const digits = values.contactValue.replace(/\D/g, "");
    if (!/^[+\d\s().-]+$/.test(values.contactValue) || digits.length < 7 || digits.length > 15) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["contactValue"],
        message: "Укажите корректный номер телефона",
      });
    }
    if (!values.messenger) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["messenger"],
        message: "Выберите мессенджер",
      });
    }
  }
});

type PhotoRequestValues = z.infer<typeof photoRequestSchema>;

type PhotoRequestDialogProps = {
  product: Product;
  productTitle: string;
};

export function PhotoRequestDialog({ product, productTitle }: PhotoRequestDialogProps) {
  const [open, setOpen] = useState(false);
  const [submissionUnavailable, setSubmissionUnavailable] = useState(false);
  const form = useForm<PhotoRequestValues>({
    resolver: zodResolver(photoRequestSchema),
    defaultValues: {
      name: "",
      contactValue: "",
      messenger: undefined,
      message: "",
      consent: false,
    },
  });
  const contactMethod = form.watch("contactMethod");

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      form.reset();
      setSubmissionUnavailable(false);
    }
  };

  const handleSubmit = (_values: PhotoRequestValues) => {
    // TODO: connect server-side delivery through Reg.ru SMTP during migration. Until then, do not transmit or store these values.
    setSubmissionUnavailable(true);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <button
          type="button"
          data-testid={`link-request-photos-${product.id}`}
          className="group mt-4 inline-flex w-fit items-center gap-2 text-sm text-muted-foreground no-underline transition-colors hover:text-foreground"
        >
          <span>Запросить дополнительные фото</span>
          <ArrowRight
            className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
            strokeWidth={1.25}
            aria-hidden="true"
          />
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto rounded-xl p-5 sm:p-6">
        <DialogHeader className="space-y-2 pr-7 text-left">
          <DialogTitle className="font-serif text-2xl font-medium leading-tight">
            Дополнительные фотографии
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed text-foreground/80">
            Оставьте контактные данные, и мы покажем выбранное изделие подробнее.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-lg bg-muted/70 px-4 py-3" data-testid={`text-photo-request-product-${product.id}`}>
          <p className="font-medium leading-snug">{productTitle}</p>
          {product.article && (
            <p className="mt-1 text-xs text-muted-foreground">Артикул: {product.article}</p>
          )}
        </div>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <Input
                          {...field}
                          autoComplete="name"
                          placeholder="Ваше имя"
                          aria-label="Ваше имя"
                          data-testid="input-photo-request-name"
                          className="h-12 rounded-lg px-3"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <fieldset className="space-y-3">
                  <legend className="text-sm">Как с вами удобнее связаться?</legend>
                  <FormField
                    control={form.control}
                    name="contactMethod"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <div className="flex flex-wrap gap-x-5 gap-y-2">
                            <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
                              <input
                                type="radio"
                                name={field.name}
                                value="phone"
                                checked={field.value === "phone"}
                                onChange={() => {
                                  field.onChange("phone");
                                  form.setValue("contactValue", "", { shouldValidate: true });
                                  form.setValue("messenger", undefined, { shouldValidate: false });
                                }}
                                data-testid="radio-photo-request-phone"
                                className="h-4 w-4 accent-primary"
                              />
                              Телефон
                            </label>
                            <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
                              <input
                                type="radio"
                                name={field.name}
                                value="email"
                                checked={field.value === "email"}
                                onChange={() => {
                                  field.onChange("email");
                                  form.setValue("contactValue", "", { shouldValidate: true });
                                  form.setValue("messenger", undefined, { shouldValidate: false });
                                }}
                                data-testid="radio-photo-request-email"
                                className="h-4 w-4 accent-primary"
                              />
                              Электронная почта
                            </label>
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </fieldset>

                {contactMethod && (
                  <FormField
                    control={form.control}
                    name="contactValue"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <Input
                            {...field}
                            type={contactMethod === "email" ? "email" : "tel"}
                            autoComplete={contactMethod === "email" ? "email" : "tel"}
                            placeholder={contactMethod === "phone" ? "Номер телефона" : "Электронная почта"}
                            aria-label={contactMethod === "phone" ? "Номер телефона" : "Электронная почта"}
                            data-testid="input-photo-request-contact"
                            className="h-12 rounded-lg px-3"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                {contactMethod === "phone" && (
                  <fieldset className="space-y-3" data-testid="photo-request-messenger-group">
                    <legend className="text-sm">Куда вам удобнее получить фотографии?</legend>
                    <FormField
                      control={form.control}
                      name="messenger"
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <div className="flex flex-wrap gap-x-5 gap-y-2">
                              {([
                                ["telegram", "Telegram"],
                                ["whatsapp", "WhatsApp"],
                                ["max", "MAX"],
                              ] as const).map(([value, label]) => (
                                <label key={value} className="inline-flex cursor-pointer items-center gap-2 text-sm">
                                  <input
                                    type="radio"
                                    name={field.name}
                                    value={value}
                                    checked={field.value === value}
                                    onChange={() => field.onChange(value)}
                                    data-testid={`radio-photo-request-messenger-${value}`}
                                    className="h-4 w-4 accent-primary"
                                  />
                                  {label}
                                </label>
                              ))}
                            </div>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </fieldset>
                )}

                <FormField
                  control={form.control}
                  name="message"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <Textarea
                          {...field}
                          placeholder="Что бы вы хотели рассмотреть подробнее? (необязательно)"
                          aria-label="Что бы вы хотели рассмотреть подробнее?"
                          data-testid="input-photo-request-message"
                          className="min-h-24 resize-y rounded-lg px-3 py-3"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="consent"
                  render={({ field }) => (
                    <FormItem className="space-y-1">
                      <div className="flex items-start gap-2">
                        <FormControl>
                          <Checkbox
                            id="photo-request-consent"
                            checked={field.value}
                            onCheckedChange={(checked) => field.onChange(checked === true)}
                            data-testid="checkbox-photo-request-consent"
                            className="mt-0.5"
                          />
                        </FormControl>
                        <label htmlFor="photo-request-consent" className="cursor-pointer text-xs leading-relaxed">
                          Даю согласие на обработку персональных данных для рассмотрения запроса дополнительных фотографий.{" "}
                          <Link href="/photo-request-consent" className="underline underline-offset-2">Текст согласия</Link>.
                        </label>
                      </div>
                      <p className="pl-6 text-xs leading-relaxed text-muted-foreground">
                        <Link href="/privacy" className="underline underline-offset-2 hover:text-foreground">Политика обработки персональных данных</Link>
                      </p>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {submissionUnavailable && (
                  <p
                    role="status"
                    aria-live="polite"
                    data-testid="status-photo-request-not-sent"
                    className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs leading-relaxed text-foreground"
                  >
                    Отправка запросов сейчас недоступна. Пожалуйста, свяжитесь с нами по почте{" "}
                    <a className="underline underline-offset-2" href="mailto:info@altamo.store">info@altamo.store</a>{" "}
                    или по телефону <a className="underline underline-offset-2" href="tel:+79165275121">+7 (916) 527-51-21</a>.
                  </p>
                )}

                <Button
                  type="submit"
                  data-testid="button-send-photo-request"
                  className="h-12 w-full rounded-lg bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90"
                >
                  Отправить запрос
                </Button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
